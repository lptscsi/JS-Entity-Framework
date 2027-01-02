namespace RIAPP.Messaging.Utils
{
    /// <summary>
    /// Генератор последовательности
    /// </summary>
    public static class SequenceGenerator
    {
        private static long _seq = 0;

        /// <summary>
        /// Генерирует следующее число
        /// </summary>
        /// <returns></returns>
        public static long Next() => Interlocked.Increment(ref _seq);
    }
}
