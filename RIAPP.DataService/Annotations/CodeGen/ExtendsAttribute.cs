using System;

namespace RIAPP.DataService.Annotations.CodeGen
{
    /// <summary>Declares base interfaces for a generated client interface.</summary>
    [AttributeUsage(AttributeTargets.Class, Inherited = false)]
    public class ExtendsAttribute : Attribute
    {
        /// <summary>Initializes the list of inherited interfaces.</summary>
        public ExtendsAttribute()
        {
            InterfaceNames = new string[0];
        }


        /// <summary>Lists the client interfaces to extend.</summary>
        public string[] InterfaceNames { get; set; }
    }
}