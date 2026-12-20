using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Registers a method for validating a submitted entity.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class ValidateAttribute : Attribute
    {
    }
}