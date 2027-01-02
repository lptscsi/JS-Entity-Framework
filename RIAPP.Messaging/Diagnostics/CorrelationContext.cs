using System.Text.Json;
using System.Diagnostics;

namespace RIAPP.Messaging.Diagnostics
{
    /// <summary>
    /// Контекст корреляции
    /// </summary>
    public class CorrelationContext : ICorrelationContext
    {
        /// <summary>
        /// Имя ключа для хранения контекста корреляции
        /// </summary>
        public const string CorrelationContextTag = "context.object";

        private static readonly object SyncLock = new object();

        private static readonly AsyncLocal<ICorrelationContext?> _currentCorrelatedContext = new AsyncLocal<ICorrelationContext?>();

        #region Свойства

        /// <summary>
        /// Возвращает текущий контекст
        /// </summary>
        public static ICorrelationContext? GetCurrent()
        {
            lock (SyncLock)
            {
                var ctx = _currentCorrelatedContext.Value;
                return ctx;
            }
        }

        /// <summary>
        /// Id контекста
        /// </summary>
        public Guid Id { get; init; }

        /// <summary>
        /// Id пользователя (если есть)
        /// </summary>
        public Guid? UserId { get; init; }

        /// <summary>
        /// Время создания
        /// </summary>
        public DateTime CreatedAt { get; init; }

        /// <summary>
        /// Имя хоста машины
        /// </summary>
        public string MachineName { get; init; }

        /// <summary>
        /// Id трассировки (если есть)
        /// </summary>
        public string? TraceId { get; init; }

        /// <summary>
        /// Передавемые вместе с контекстом заголовки
        /// </summary>
        public ActivityHeaders Headers { get; init; } = new ActivityHeaders();

        #endregion

        /// <summary>
        /// Конструктор
        /// </summary>
        public CorrelationContext()
        {
            Id = Guid.NewGuid();
            CreatedAt = DateTime.Now;
            MachineName = Environment.MachineName;
            TraceId = Activity.Current?.TraceId.ToString();
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="id"></param>
        /// <param name="userId"></param>
        private CorrelationContext(Guid id, Guid? userId)
            : this()
        {
            Id = id;
            UserId = userId;
            TraceId = Activity.Current?.TraceId.ToString();
        }

        /// <summary>
        /// Возвращает пустой контекст корреляции
        /// </summary>
        public static ICorrelationContext GetEmpty()
        {
            var ctx = new CorrelationContext();
            _currentCorrelatedContext.Value = ctx;
            return ctx;
        }

        /// <summary>
        /// Возвращает новый контекст корреляции
        /// </summary>
        /// <param name="id"></param>
        /// <param name="userId"></param>
        /// <returns></returns>
        public static ICorrelationContext Create(Guid id, Guid? userId = null)
        {
            var ctx = new CorrelationContext(id, userId);
            _currentCorrelatedContext.Value = ctx;
            return ctx;
        }

        /// <summary>
        /// Десериализует контекст из строки
        /// </summary>
        /// <param name="str"></param>
        /// <returns></returns>
        public static Task<CorrelationContext?> FromString(string? str)
        {
            var ctx = string.IsNullOrEmpty(str) ? null : JsonSerializer.Deserialize<CorrelationContext>(str);
            _currentCorrelatedContext.Value = ctx;
            return Task.FromResult(ctx);
        }

        /// <summary>
        /// Возвращает сериализованное представление контекста
        /// </summary>
        /// <returns></returns>
        public override string ToString()
        {
            return JsonSerializer.Serialize(this);
        }
    }
}
