/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { IIndexer } from "../int";
import { ERROR } from "./error";
import { CoreUtils } from "./coreutils";


const { Indexer } = CoreUtils, error = ERROR, MAX_NUM = 99999900000;
let taskQueue: TaskQueue | null = null;

/** Deferred work that can be cancelled by task identifier. */
export interface IQueue {
    /** Prevents the identified pending task from running. */
    cancel: (taskId: number) => void;
    /** Schedules work for a later batch and returns its cancellation identifier. */
    enque: (func: () => any) => number;
    /** Cancels the pending timer and discards the queued tasks without running them. */
    reset: () => void;
}

/** Shared scheduling contract for framework callbacks. */
export interface ITaskQueue {
    /** Schedules work for a later batch and returns its cancellation identifier. */
    enque(task: () => void): number;
    /** Prevents the identified pending task from running. */
    cancel(taskId: number): void;
    /** Cancels the pending timer and discards the queued tasks without running them. */
    reset(): void;
}

interface ITask {
    taskId: number;
    func: (() => void) | null;
}

/** Creates an independent queue with a batching delay in milliseconds. */
export function createQueue(interval: number = 0): IQueue {
  let _tasks: ITask[] = [], _taskMap: IIndexer<ITask> = Indexer(),
    _timer: any = null, _newTaskId = 1;

    const _queue: IQueue = {
        cancel: function (taskId: number): void {
            const task = _taskMap[taskId];
            if (!!task) {
                // cancel task by setting its func to null!!!
                task.func = null;
            }
        },
        enque: function (func: () => any): number {
            const taskId = _newTaskId;
            _newTaskId += 1;
            const task: ITask = { taskId: taskId, func: func };
            _tasks.push(task);
            _taskMap[taskId] = task;

            if (!_timer) {
                _timer = setTimeout(() => {
                    const arr = _tasks;
                    _timer = null;
                    _tasks = [];
                    // recycle generated nums if they are too big
                    if (_newTaskId > MAX_NUM) {
                        _newTaskId = 1;
                    }

                    try {
                        arr.forEach((task) => {
                            try {
                                if (!!task.func) {
                                    task.func();
                                }
                            } catch (err) {
                                error.handleError(_queue, err, _queue);
                            }
                        });
                    } finally {
                        // reset the map after all the tasks in the queue have been executed
                        // so a task can be cancelled from another task
                        _taskMap = Indexer();
                        // add tasks which were queued while tasks were executing (from inside the tasks) to the map
                        for (let i = 0; i < _tasks.length; i += 1) {
                            _taskMap[_tasks[i].taskId] = _tasks[i];
                        };
                    }
                }, interval);
            }

            return taskId;
        },
        reset: function (): void {
            if (!!_timer) {
                clearTimeout(_timer);
                _timer = null;
            }
            _tasks = [];
            _taskMap = Indexer();
        }
    };

    return _queue;
}


/** Returns the shared task scheduler. */
export function getTaskQueue(): ITaskQueue {
    if (!taskQueue) {
        taskQueue = new TaskQueue();
    }
    return taskQueue;
}

/** TaskQueue schedules framework callbacks in deferred batches. */
class TaskQueue implements ITaskQueue {
    private _queue: IQueue;

    constructor() {
        this._queue = createQueue(0);
    }

    /** Schedules work and returns its cancellation identifier. */
    enque(task: () => void): number {
        return this._queue.enque(task);
    }

    /** Prevents a pending callback from running. */
    cancel(taskId: number): void {
        this._queue.cancel(taskId);
    }

    /** Cancels the pending timer and discards the queued tasks without running them. */
    reset(): void {
        this._queue.reset();
    }
}

