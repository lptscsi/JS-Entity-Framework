using System;

namespace RIAPP.DataService.Annotations.CodeGen
{
    /// <summary>Requests a named client list for the annotated type.</summary>
    [AttributeUsage(AttributeTargets.Class, Inherited = false)]
    public class ListAttribute : Attribute
    {
        /// <summary>Names the generated list.</summary>
        public string ListName { get; set; }
    }
}