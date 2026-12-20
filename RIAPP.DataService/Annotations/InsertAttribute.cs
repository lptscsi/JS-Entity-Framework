using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Registers a method as the insertion handler for its set.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class InsertAttribute : Attribute
    {
    }
}