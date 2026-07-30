using RIAPP.DataService.Core.Types;
using System;
using System.Reflection;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>
    /// Информация о методе
    /// </summary>
    public class MethodInfoData
    {
        public Type EntityType;

        /// <summary>
        ///  if this method is implemented in a data manager instead of the data service
        /// </summary>
        public bool IsInDataManager;


        public MethodInfo MethodInfo;

        /// <summary>
        /// Какой тип метода (query, insert, update, delete ... method?)
        /// </summary>
        public MethodType MethodType;

        /// <summary>
        /// Ссылка на CLR тип владельца метода
        /// </summary>
        public Type OwnerType;
    }
}