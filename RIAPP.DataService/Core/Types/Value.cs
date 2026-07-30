#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Значение поля
    /// </summary>
    public class Value
    {
        /// <summary>
        /// Конструктор
        /// </summary>
        public Value()
        {
            val = null;
            ord = -1;
        }


        /// <summary>
        /// Значение
        /// </summary>
        public string? val { get; set; }

        /// <summary>
        /// Порядок (номер)
        /// </summary>
        public int ord { get; set; }
    }
}