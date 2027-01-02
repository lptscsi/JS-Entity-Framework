using System.Text.RegularExpressions;

namespace RIAPP.Messaging.Utils
{
    /// <summary>
    /// Класс расширений
    /// </summary>
    public static class CommonExtensions
    {
        /// <summary>
        /// Проверяет, Является ли ошибка - отменой выполнения
        /// </summary>
        /// <param name="exception"></param>
        /// <returns></returns>
        public static bool IsCancel(this Exception? exception)
        {
            if (exception == null)
            {
                return false;
            }
            if (exception is OperationCanceledException)
            {
                return true;
            }

            return exception.InnerException.IsCancel();
        }

        /// <summary>
        /// Преобразование double в Int32
        /// </summary>
        /// <returns></returns>
        public static int ToInt32(this double value)
        {
            return Convert.ToInt32(value);
        }

        /// <summary>
        /// Проверка на то, что число находится среди значений инумератора
        /// </summary>
        /// <param name="num">Число</param>
        /// <param name="enums">Массив инумераторов</param>
        /// <returns></returns>
        public static bool IsInEnumsList<T>(this int num, params T[] enums)
        {
            return enums.Any(e => num == Convert.ToInt32(e));
        }

        /// <summary>
        /// Проверка на то, что значение находится среди значений инумератора
        /// </summary>
        /// <param name="num">Значение</param>
        /// <param name="enums">Массив инумераторов</param>
        /// <returns></returns>
        public static bool IsInEnumsList<T>(this T num, params T[] enums)
        {
            return enums != null && enums.Any(e => Convert.ToInt32(num) == Convert.ToInt32(e));
        }

        /// <summary>
        /// Удаляет все пробелы из строки
        /// </summary>
        /// <param name="source"></param>
        /// <returns></returns>
        public static string RemoveWhitespaces(this string source)
        {
            if (string.IsNullOrEmpty(source))
            {
                return source;
            }
            return Regex.Replace(source, @"\s", string.Empty);
        }
    }
}
