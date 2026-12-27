using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Registers a handler for reloading one row.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class RefreshAttribute : Attribute
    {
    }
}