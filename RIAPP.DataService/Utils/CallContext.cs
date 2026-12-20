using System;
using System.Threading;

namespace RIAPP.DataService.Utils
{
    /// <summary>Maintains nested context scopes across asynchronous continuations.</summary>
    /// <typeparam name="T">Requested model type.</typeparam>
    public class CallContext<T> : IDisposable
        where T : class
    {
        private static readonly AsyncLocal<CallContext<T>> _asyncLocal = new();
        private static CallContext<T> _currentScope
        {
            get => _asyncLocal.Value;
            set => _asyncLocal.Value = value;
        }

        private readonly object SyncRoot = new();
        private readonly CallContext<T> _outerScope;
        private readonly T _contextData;
        private bool _isDisposed;

        /// <summary>Provides the innermost active value or null outside a scope.</summary>
        public static T CurrentContext
        {
            get
            {
                CallContext<T> cur = _currentScope;
                return cur?._contextData;
            }
        }

        /// <summary>Pushes a value onto the current asynchronous execution context.</summary>
        /// <param name="contextData">Value to make current in this execution context.</param>
        public CallContext(T contextData)
        {
            _isDisposed = true;
            _outerScope = null;
            _contextData = contextData;
            _outerScope = _currentScope;
            _isDisposed = false;
            _currentScope = this;
        }

        /// <summary>Runs the non-deterministic cleanup path for an abandoned scope.</summary>
        ~CallContext()
        {
            Dispose(false);
        }


        /// <summary>Restores the enclosing scope and releases disposable context data.</summary>
        public void Dispose()
        {
            Dispose(true);
            GC.SuppressFinalize(this);
        }


        #region private methods and properties

        /// <summary>Rejects access after the ambient scope has been released.</summary>
        private void CheckDisposed()
        {
            if (_isDisposed)
            {
                throw new ObjectDisposedException("CallContext");
            }
        }

        /// <summary>Skips disposed ancestors when unwinding a live scope.</summary>
        /// <param name="disposing">True when releasing managed resources explicitly.</param>
        private void Dispose(bool disposing)
        {
            if (_isDisposed)
            {
                return;
            }

            if (disposing)
            {
                lock (SyncRoot)
                {
                    if (_isDisposed)
                    {
                        return;
                    }

                    CallContext<T> outerScope = _outerScope;
                    while (outerScope != null && outerScope._isDisposed)
                    {
                        outerScope = outerScope._outerScope;
                    }

                    try
                    {
                        _currentScope = outerScope;
                    }
                    finally
                    {
                        _isDisposed = true;
                        if (_contextData is IDisposable)
                        {
                            ((IDisposable)_contextData).Dispose();
                        }
                    }
                }
            }
            else
            {
                _isDisposed = true;
            }
        }

        #endregion
    }
}