namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Значение возвращаемое на клиент для записи данных
    /// </summary>
    public class Row
    {
        /// <summary>
        /// Конструктор
        /// </summary>
        public Row()
        {
            v = [];
            k = string.Empty;
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="v"></param>
        /// <param name="k"></param>
        public Row(object[] v, string k)
        {
            this.v = v;
            this.k = k;
        }

        /// <summary>
        /// Список значений полей в виде строк
        /// для объектных полей значение поля в виде массива, поэтому используется тип object
        /// </summary>
        public object[] v { get; set; }

        /// <summary>
        ///  Уникальный ключ записи (состоит из соединенных разделителем ; знчений)
        /// </summary>
        public string k { get; set; }
    }
}