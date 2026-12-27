using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Registers a method for applying changes to existing rows.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class UpdateAttribute : Attribute
    {
    }
}