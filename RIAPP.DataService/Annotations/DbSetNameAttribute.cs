using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Associates an operation with a named entity set.</summary>
    /// <param name="name">Registered name of the entity set.</param>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class DbSetNameAttribute(string name) : Attribute
    {
        /// <summary>Identifies the set handled by the annotated method.</summary>
        public string DbSetName { get; } = name;
    }
}