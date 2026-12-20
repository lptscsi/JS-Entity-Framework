using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Registers a method as the deletion handler for its set.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class DeleteAttribute : Attribute
    {
    }
}