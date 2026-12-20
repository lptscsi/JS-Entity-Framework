using System;

namespace RIAPP.DataService.Annotations
{
    /// <summary>Makes a service method available for direct client invocation.</summary>
    [AttributeUsage(AttributeTargets.Method, Inherited = false)]
    public class InvokeAttribute : Attribute
    {
    }
}