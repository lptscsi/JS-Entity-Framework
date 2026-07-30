using System;
using System.ComponentModel;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>
    /// Информация о наборе данных (для метаданных)
    /// </summary>
    public class DbSetInfo
    {
        #region Fields

        private readonly FieldsList _fields = [];

        #endregion

        /// <summary>
        /// Коструктор
        /// </summary>
        /// <param name="dbSetName"></param>
        public DbSetInfo(string dbSetName)
        {
            this.dbSetName = dbSetName;
            enablePaging = true;
            pageSize = 100;
            _isTrackChanges = false;
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="dbSetName"></param>
        /// <param name="fields"></param>
        public DbSetInfo(string dbSetName, FieldsList fields)
            : this(dbSetName)
        {
            _fields = fields;
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="other"></param>
        public DbSetInfo(DbSetInfo other)
        {
            dbSetName = other.dbSetName;
            _fields = other._fields;
            enablePaging = other.enablePaging;
            pageSize = other.pageSize;
            _isTrackChanges = other._isTrackChanges;
            _EntityType = other._EntityType;
            _HandlerType = other._HandlerType;
            _ValidatorType = other._ValidatorType;
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="other"></param>
        /// <param name="fields"></param>
        public DbSetInfo(DbSetInfo other, FieldsList fields)
            : this(other)
        {
            _fields = fields;
        }

        /// <summary>
        /// Список полей
        /// </summary>
        public IFieldsList fieldInfos => _fields;

        /// <summary>
        /// Включено ли пэйджирование (paging) результатов
        /// </summary>
        public bool enablePaging { get; set; }

        /// <summary>
        /// Размер страницы
        /// </summary>
        public int pageSize { get; set; }

        /// <summary>
        /// Имя набора данных
        /// </summary>
        public string dbSetName { get; set; }

        #region Server Side Properties

        /// <summary>
        /// Поля, которые включаются в результат запроса
        /// </summary>
        /// <returns></returns>
        public Field[] GetInResultFields()
        {
            return _fields.GetInResultFields();
        }

        /// <summary>
        /// Поля первичного ключа
        /// </summary>
        /// <returns></returns>
        public Field[] GetPKFields()
        {
            return _fields.GetPKFields();
        }

        /// <summary>
        /// Поля используемые для оптимистической блокировке
        /// </summary>
        /// <returns></returns>
        public Field GetTimeStampField()
        {
            return _fields.GetTimeStampField();
        }

#pragma warning disable IDE1006 // Naming Styles
        internal Type _EntityType { get; set; }
#pragma warning restore IDE1006 // Naming Styles

#pragma warning disable IDE1006 // Naming Styles
        internal Type _HandlerType { get; set; }
#pragma warning restore IDE1006 // Naming Styles

#pragma warning disable IDE1006 // Naming Styles
        internal Type _ValidatorType { get; set; }
#pragma warning restore IDE1006 // Naming Styles

        [DefaultValue(false)]
#pragma warning disable IDE1006 // Naming Styles
        internal bool _isTrackChanges { get; set; }
#pragma warning restore IDE1006 // Naming Styles

        #endregion

    }
}