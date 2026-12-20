using System;

namespace RIAPP.DataService.Core.Exceptions
{
    /// <summary>Formats service failures for diagnostics and client responses.</summary>
    public static class ExceptionEx
    {
        /// <summary>Combines messages from the exception chain for server diagnostics.</summary>
        /// <param name="exception">Failure to inspect.</param>
        /// <param name="includeStackTrace">True to include stack trace information, false by default.</param>
        /// <returns>The nested messages and requested stack information.</returns>
        public static string GetFullMessage(this Exception exception, bool includeStackTrace = false)
        {
            string result = exception.GetType().Name + ": " + exception.Message;
            while (exception.InnerException != null)
            {
                result = exception.InnerException.GetType().Name + ": " + exception.InnerException.Message + Environment.NewLine + result;
                exception = exception.InnerException;
            }
            if (includeStackTrace)
            {
                if (exception.InnerException != null)
                {
                    result = result + Environment.NewLine + exception.InnerException.StackTrace;
                }
                else
                {
                    result = result + Environment.NewLine + exception.StackTrace;
                }
            }

            return result;
        }

        /// <summary>Extracts the outer exception message for the client.</summary>
        /// <param name="exception">Failure to inspect.</param>
        /// <returns>The message without inner exception details.</returns>
        public static string GetFriendlyMessage(this Exception exception)
        {
            string result = exception.Message;


            return result;
        }
    }
}
