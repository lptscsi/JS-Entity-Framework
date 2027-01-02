using RIAPP.Messaging.Contracts.Headers;
using RIAPP.Messaging.Events;
using RIAPP.Messaging.Diagnostics;
using System.Diagnostics;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Вспомогательный класс для OpenTelemetry
    /// </summary>
    public static class ActivityPropagator
    {
        internal static readonly ActivitySource Source = new("RIAPP.Messaging");

        internal static Activity? StartConsumer(string name, CorrelationContext context)
        {
            context.Headers.TryGetLastValue("traceparent", out var parent);
            context.Headers.TryGetLastValue("tracestate", out var state);
            ActivityContext.TryParse(parent, state, out var producer);
            return Source.StartActivity(name, ActivityKind.Consumer, producer);
        }

        /// <summary>
        /// Обрабатывет отправку сообщения
        /// </summary>
        /// <param name="msg"></param>
        /// <exception cref="InvalidOperationException"></exception>
        public static Guid OnMessageSend(IMessage msg)
        {
            ICorrelationContext correlationContext = CorrelationContext.GetEmpty();
            string activityName = msg.GetType().Name;
            var activity = Source.StartActivity(activityName, ActivityKind.Producer);

            try
            {
                if (msg is ILoggableMessage loggable)
                {
                    activity?.SetTag("message.data", loggable.GetInfo());
                }

                if ((activity ?? Activity.Current) is { Id: string parent } current)
                {
                    correlationContext.Headers.Add("traceparent", parent);
                    if (current.TraceStateString is string state)
                        correlationContext.Headers.Add("tracestate", state);
                }
                MessageHeaders? messageHeaders = msg.Headers as MessageHeaders
                    ?? throw new InvalidOperationException("msg.Headers == null");
                messageHeaders.Set(CorrelationContext.CorrelationContextTag, correlationContext.ToString());
                return correlationContext.Id;
            }
            catch (Exception ex)
            {
                activity?.AddException(ex);
                activity?.SetStatus(ActivityStatusCode.Error);
                throw;
            }
            finally
            {
                activity?.Dispose();
            }
        }

        /// <summary>
        /// Возвращает контекст корреляции
        /// </summary>
        /// <param name="msg"></param>
        /// <returns></returns>
        public static async Task<CorrelationContext> GetCorrelationContext(this IMessage msg)
        {
            CorrelationContext? correlationContext = null;

            var header = msg.Headers.GetValue(CorrelationContext.CorrelationContextTag);

            if (header != null)
            {
                correlationContext = await CorrelationContext.FromString(header);
            }

            if (correlationContext == null)
            {
                correlationContext = CorrelationContext.GetEmpty() as CorrelationContext;
            }

            return correlationContext!;
        }
    }
}
