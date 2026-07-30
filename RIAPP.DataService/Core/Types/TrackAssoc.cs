#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Сопоставление главный- подчиненный
    /// </summary>
    public class TrackAssoc
    {
        /// <summary>
        /// Имя связи
        /// </summary>
        public required string assocName { get; set; }

        /// <summary>
        /// Значение ключа для родителя
        /// </summary>
        public required string parentKey { get; set; }

        /// <summary>
        /// Значение ключа для подчиненного
        /// </summary>
        public required string childKey { get; set; }
    }
}