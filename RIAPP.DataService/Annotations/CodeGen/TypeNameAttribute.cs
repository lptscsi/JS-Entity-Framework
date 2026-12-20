using System;

namespace RIAPP.DataService.Annotations.CodeGen
{
    /// <summary>Overrides the CLR name used in generated client declarations.</summary>
    /// <param name="name">Name to emit in client source.</param>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Enum, Inherited = false)]
    public class TypeNameAttribute(string name) : Attribute
    {
        /// <summary>Provides the client-facing type name.</summary>
        public string Name { get; set; } = name;
    }
}