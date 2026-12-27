using RIAPP.DataService.Core.Types;
using System;
using System.Reflection;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Identifies the server method that implements a service operation.</summary>
    public class MethodInfoData
    {
        /// <summary>Specifies the entity type associated with the operation.</summary>
        public Type EntityType;

        /// <summary>Indicates whether the method belongs to a set-specific manager.</summary>
        public bool IsInDataManager;


        /// <summary>Provides the reflected method used for dispatch.</summary>
        public MethodInfo MethodInfo;

        /// <summary>Classifies the operation for handler selection.</summary>
        public MethodType MethodType;

        /// <summary>Identifies the CLR type declaring the handler.</summary>
        public Type OwnerType;
    }
}