namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Запрос на выполнение выборки данных
    /// </summary>
    public class QueryRequest : IUseCaseRequest<QueryResponse>
    {
        /// <summary>
        /// Имя набора данных
        /// </summary>
        public string dbSetName { get; set; }

        /// <summary>
        /// Имя запроса (метод выполнения запроса)
        /// </summary>
        public string queryName { get; set; }

        /// <summary>
        /// Фильтр данных для запроса
        /// </summary>
        public FilterInfo filterInfo { get; set; } = new FilterInfo();

        /// <summary>
        /// Критерии сортировки
        /// </summary>
        public SortInfo sortInfo { get; set; } = new SortInfo();

        public MethodParameters paramInfo { get; set; } = new MethodParameters();

        /// <summary>
        /// Индекс страницы данных
        /// </summary>
        public int pageIndex { get; set; }

        /// <summary>
        /// Размер страницы данных
        /// </summary>
        public int pageSize { get; set; }

        /// <summary>
        /// Какое количество страниц данных запрашивается (за 1 раз)
        /// </summary>
        public int pageCount { get; set; }

        /// <summary>
        /// Включать ли расчет общего количества записей
        /// </summary>
        public bool isIncludeTotalCount { get; set; }

        /// <summary>
        /// Информация о наборе данных
        /// </summary>
        internal DbSetInfo _dbSetInfo { get; set; }
    }
}