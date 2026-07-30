namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Запрос изменения данных
    /// </summary>
    public class ChangeSetRequest : IUseCaseRequest<ChangeSetResponse>
    {
        /// <summary>
        /// Коструктор
        /// </summary>
        public ChangeSetRequest()
        {
            dbSets = [];
            trackAssocs = [];
        }

        /// <summary>
        /// Список наборов данных
        /// </summary>
        public DbSetList dbSets { get; set; }

        /// <summary>
        /// Связи между сущностями для правильного обновления первичных ключей
        /// в связанных сущностях: родитель - подчиненный
        /// </summary>
        public TrackAssocList trackAssocs { get; set; }
    }
}