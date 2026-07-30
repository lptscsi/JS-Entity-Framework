namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Информация о наборе данных передаваемая на клиент
    /// </summary>
    public class DbSet
    {
        /// <summary>
        /// Коструктор
        /// </summary>
        public DbSet()
        {
            rows = [];
        }

        /// <summary>
        /// Имя набора данных
        /// </summary>
        public required string dbSetName { get; set; }

        /// <summary>
        /// Данные записей
        /// </summary>
        public required RowsList rows { get; set; }
    }
}
