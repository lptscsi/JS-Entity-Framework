using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Exposes a method as a named query.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class QueryAttribute : Attribute
    {
    }
}