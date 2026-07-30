namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Запрос на получения свежих данных с сервера
    /// </summary>
    public class RefreshRequest : IUseCaseRequest<RefreshResponse>
    {
        /// <summary>
        /// Имя набора данных
        /// </summary>
        public string dSetName { get; set; }

        /// <summary>
        /// Запись которую надо обновить (освежить)
        /// </summary>
        public RowInfo rowInfo { get; set; }

#pragma warning disable IDE1006 // Naming Styles
        internal DbSetInfo _dbSetInfo { get; set; }
#pragma warning restore IDE1006 // Naming Styles
    }
}