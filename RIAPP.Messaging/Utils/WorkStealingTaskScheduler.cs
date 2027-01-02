//--------------------------------------------------------------------------
//
//  Copyright (c) Microsoft Corporation.  All rights reserved.
//
//  File: WorkStealingTaskScheduler.cs
//
//--------------------------------------------------------------------------

namespace RIAPP.Messaging.Utils
{
    /// <summary>
    /// Шедюлер с собственным пулом потоков
    /// </summary>
    public class WorkStealingTaskScheduler : TaskScheduler, IDisposable
    {
        private readonly int m_concurrencyLevel;
        private readonly ThreadPriority m_threadPriority;
        private readonly Queue<Task> m_queue = new Queue<Task>();
        private readonly WorkStealingQueue<Task>[] m_wsQueues;
        private readonly Lazy<Thread[]> m_threads;
        private volatile bool m_shutdown;
        [ThreadStatic]
        private static WorkStealingTaskScheduler? m_owner;
        [ThreadStatic]
        private static WorkStealingQueue<Task>? m_wsq;

        /// <summary>Initializes a new instance of the WorkStealingTaskScheduler class.</summary>
        /// <remarks>This constructors defaults to using one thread per processor.</remarks>
        public WorkStealingTaskScheduler()
            : this(Environment.ProcessorCount, ThreadPriority.Normal) { }

        /// <summary>Initializes a new instance of the WorkStealingTaskScheduler class.</summary>
        /// <param name="concurrencyLevel">The number of threads to use in the scheduler.</param>
        public WorkStealingTaskScheduler(int concurrencyLevel, ThreadPriority threadPriority)
        {
            // Store the concurrency level
            if (concurrencyLevel <= 0) throw new ArgumentOutOfRangeException("concurrencyLevel");
            m_concurrencyLevel = concurrencyLevel;
            m_threadPriority = threadPriority;

            m_wsQueues = [.. Enumerable.Range(0, concurrencyLevel).Select(_ => new WorkStealingQueue<Task>())];

            // Set up threads
            m_threads = new Lazy<Thread[]>(() =>
            {
                var threads = new Thread[m_concurrencyLevel];
                for (int i = 0; i < threads.Length; i++)
                {
                    var queue = m_wsQueues[i];
                    threads[i] = new Thread(() => DispatchLoop(queue)) { IsBackground = true, Priority = threadPriority };
                    threads[i].Start();
                }
                return threads;
            });
        }

        /// <summary>Queues a task to the scheduler.</summary>
        /// <param name="task">The task to be scheduled.</param>
        protected override void QueueTask(Task task)
        {
            lock (m_queue)
            {
                ObjectDisposedException.ThrowIf(m_shutdown, this);
                if ((task.CreationOptions & TaskCreationOptions.LongRunning) != 0)
                {
                    new Thread(() => TryExecuteTask(task))
                    {
                        IsBackground = true,
                        Priority = m_threadPriority
                    }.Start();
                    return;
                }

                _ = m_threads.Value;
                if (m_owner == this && m_wsq != null && (task.CreationOptions & TaskCreationOptions.PreferFairness) == 0)
                    m_wsq.LocalPush(task);
                else
                    m_queue.Enqueue(task);

                Monitor.Pulse(m_queue);
            }
        }

        /// <inheritdoc/>
        protected override bool TryExecuteTaskInline(Task task, bool taskWasPreviouslyQueued)
        {
            return m_owner == this && (taskWasPreviouslyQueued || !m_shutdown) && TryExecuteTask(task);
        }

        /// <inheritdoc/>
        public override int MaximumConcurrencyLevel
        {
            get { return m_concurrencyLevel; }
        }

        /// <summary>Gets all of the tasks currently scheduled to this scheduler.</summary>
        /// <returns>An enumerable containing all of the scheduled tasks.</returns>
        protected override IEnumerable<Task> GetScheduledTasks()
        {
            // Keep track of all of the tasks we find
            List<Task> tasks = new List<Task>();

            // Get all of the global tasks.  We use TryEnter so as not to hang
            // a debugger if the lock is held by a frozen thread.
            bool lockTaken = false;
            try
            {
                Monitor.TryEnter(m_queue, ref lockTaken);
                if (lockTaken) tasks.AddRange(m_queue.ToArray());
                else throw new NotSupportedException();
            }
            finally
            {
                if (lockTaken) Monitor.Exit(m_queue);
            }

            // Now get all of the tasks from the work-stealing queues
            WorkStealingQueue<Task>?[] queues = m_wsQueues;
            for (int i = 0; i < queues.Length; i++)
            {
                WorkStealingQueue<Task>? wsq = queues[i];
                if (wsq != null) tasks.AddRange(wsq.ToArray());
            }

            // Return to the debugger all of the collected task instances
            return tasks;
        }

        /// <summary>Only the owning worker pushes and pops its local queue.</summary>
        private void DispatchLoop(WorkStealingQueue<Task> local)
        {
            m_owner = this;
            m_wsq = local;
            try
            {
                while (true)
                {
                    Task? task = null;
                    if (!local.LocalPop(ref task))
                    {
                        lock (m_queue)
                        {
                            while (!m_queue.TryDequeue(out task))
                            {
                                foreach (var other in m_wsQueues)
                                {
                                    if (other != local && other.TrySteal(ref task))
                                        break;
                                }
                                if (task != null)
                                    break;
                                if (m_shutdown)
                                    return;

                                Monitor.Wait(m_queue);
                            }
                        }
                    }
                    if (task != null)
                        TryExecuteTask(task);
                }
            }
            finally
            {
                m_wsq = null;
                m_owner = null;
            }
        }

        /// <summary>Reject new work and drain accepted tasks. Workers cannot join their own pool.</summary>
        public void Dispose()
        {
            lock (m_queue)
            {
                m_shutdown = true;
                Monitor.PulseAll(m_queue);
            }
            if (m_owner != this && m_threads.IsValueCreated)
            {
                foreach (var thread in m_threads.Value)
                    thread.Join();
            }
        }
    }

    /// <summary>A work-stealing queue.</summary>
    /// <typeparam name="T">Specifies the type of data stored in the queue.</typeparam>
    internal class WorkStealingQueue<T>
        where T : class?
    {
        private const int INITIAL_SIZE = 32;
        private T?[] m_array = new T[INITIAL_SIZE];
        private int m_mask = INITIAL_SIZE - 1;
        private volatile int m_headIndex = 0;
        private volatile int m_tailIndex = 0;

        private object m_foreignLock = new object();

        internal void LocalPush(T obj)
        {
            int tail = m_tailIndex;

            // When there are at least 2 elements' worth of space, we can take the fast path.
            if (tail < m_headIndex + m_mask)
            {
                m_array[tail & m_mask] = obj;
                m_tailIndex = tail + 1;
            }
            else
            {
                // We need to contend with foreign pops, so we lock.
                lock (m_foreignLock)
                {
                    int head = m_headIndex;
                    int count = m_tailIndex - m_headIndex;

                    // If there is still space (one left), just add the element.
                    if (count >= m_mask)
                    {
                        // We're full; expand the queue by doubling its size.
                        T?[] newArray = new T[m_array.Length << 1];
                        for (int i = 0; i < m_array.Length; i++)
                            newArray[i] = m_array[(i + head) & m_mask];

                        // Reset the field values, incl. the mask.
                        m_array = newArray;
                        m_headIndex = 0;
                        m_tailIndex = tail = count;
                        m_mask = (m_mask << 1) | 1;
                    }

                    m_array[tail & m_mask] = obj;
                    m_tailIndex = tail + 1;
                }
            }
        }

        internal bool LocalPop(ref T? obj)
        {
            while (true)
            {
                // Decrement the tail using a fence to ensure subsequent read doesn't come before.
                int tail = m_tailIndex;
                if (m_headIndex >= tail)
                {
                    obj = null;
                    return false;
                }

                tail -= 1;
#pragma warning disable 0420
                Interlocked.Exchange(ref m_tailIndex, tail);
#pragma warning restore 0420

                // If there is no interaction with a take, we can head down the fast path.
                if (m_headIndex <= tail)
                {
                    int idx = tail & m_mask;
                    obj = m_array[idx];

                    // Check for nulls in the array.
                    if (obj == null) continue;

                    m_array[idx] = null;
                    return true;
                }
                else
                {
                    // Interaction with takes: 0 or 1 elements left.
                    lock (m_foreignLock)
                    {
                        if (m_headIndex <= tail)
                        {
                            // Element still available. Take it.
                            int idx = tail & m_mask;
                            obj = m_array[idx];

                            // Check for nulls in the array.
                            if (obj == null) continue;

                            m_array[idx] = null;
                            return true;
                        }
                        else
                        {
                            // We lost the race, element was stolen, restore the tail.
                            m_tailIndex = tail + 1;
                            obj = null;
                            return false;
                        }
                    }
                }
            }
        }

        internal bool TrySteal(ref T? obj)
        {
            obj = null;

            while (true)
            {
                if (m_headIndex >= m_tailIndex)
                    return false;

                lock (m_foreignLock)
                {
                    // Increment head, and ensure read of tail doesn't move before it (fence).
                    int head = m_headIndex;
#pragma warning disable 0420
                    Interlocked.Exchange(ref m_headIndex, head + 1);
#pragma warning restore 0420

                    if (head < m_tailIndex)
                    {
                        int idx = head & m_mask;
                        obj = m_array[idx];

                        // Check for nulls in the array.
                        if (obj == null) continue;

                        m_array[idx] = null;
                        return true;
                    }
                    else
                    {
                        // Failed, restore head.
                        m_headIndex = head;
                        obj = null;
                    }
                }

                return false;
            }
        }

        internal T[] ToArray()
        {
            List<T> list = new List<T>();
            for (int i = m_tailIndex - 1; i >= m_headIndex; i--)
            {
                T? obj = m_array[i & m_mask];
                if (obj != null) list.Add(obj);
            }
            return list.ToArray();
        }
    }
}
