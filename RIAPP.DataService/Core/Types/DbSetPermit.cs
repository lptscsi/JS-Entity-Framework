namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Разрешения на действие  с абором данных (сейчас все возвращают true)
    /// </summary>
    public class DbSetPermit
    {
        /// <summary>
        /// Имя набора данных
        /// </summary>
        public required string dbSetName { get; set; }

        public required bool canAddRow { get; set; }

        public required bool canEditRow { get; set; }

        public required bool canDeleteRow { get; set; }

        public required bool canRefreshRow { get; set; }
    }
}