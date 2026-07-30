using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Ответ на запрос изменения данных <see cref="ChangeSetRequest"/>
    /// </summary>
    /// <param name="request"></param>
    public class ChangeSetResponse(ChangeSetRequest request)
    {
        /// <summary>
        /// Список наборов данных
        /// </summary>
        public DbSetList dbSets { get; set; } = request.dbSets;

        /// <summary>
        /// Информация об ошибке (если была)
        /// </summary>
        public ErrorInfo? error { get; set; }

        /// <summary>
        /// Дополнительные наборы данных (если есть)
        /// </summary>
        public IEnumerable<Subset>? subsets { get; set; }
    }
}