using System.ComponentModel;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Сопоставление родительских и подчиненнх полей для связи сущностей
    /// </summary>
    public class FieldRel
    {
        /// <summary>
        /// Имя поля родителя
        /// </summary>
        public string parentField { get; set; }

        /// <summary>
        /// Имя поля подчиненного
        /// </summary>
        public string childField { get; set; }
    }


    /// <summary>
    /// Связъ между родительской и подчненных наборов данных
    /// </summary>
    public class Association
    {
        /// <summary>
        /// Уникальное имя объекта <see cref="Association"/>
        /// </summary>
        public string name { get; set; }

        /// <summary>
        /// Имя родительского набора данных
        /// </summary>
        public string parentDbSetName { get; set; }

        /// <summary>
        /// Имя подчиненного набора данных
        /// </summary>
        public string childDbSetName { get; set; }

        /// <summary>
        ///  Имя для свойства навигации от подчинненной сущности к родительской
        /// </summary>
        public string childToParentName { get; set; }

        /// <summary>
        ///  Имя для свойства навигации от родительской сущности к подчиненной
        /// </summary>
        public string parentToChildrenName { get; set; }

        /// <summary>
        /// Тип действия при удалении родительской сущности
        /// </summary>
        public DeleteAction onDeleteAction { get; set; }

        /// <summary>
        /// Набор полей участвующих в связи между родителем и подчиненным
        /// </summary>
        [DesignerSerializationVisibility(DesignerSerializationVisibility.Content)]
        public FieldRelList fieldRels { get; } = [];
    }
}