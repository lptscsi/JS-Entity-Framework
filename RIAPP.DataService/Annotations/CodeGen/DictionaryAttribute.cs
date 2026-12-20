using System;

namespace RIAPP.DataService.Annotations.CodeGen
{
    /// <summary>Describes a client dictionary built from the annotated type.</summary>
    [AttributeUsage(AttributeTargets.Class, Inherited = false)]
    public class DictionaryAttribute : Attribute
    {
        /// <summary>Names the property used to index the dictionary.</summary>
        public string KeyName { get; set; }

        /// <summary>Names the generated dictionary type.</summary>
        public string DictionaryName { get; set; }
    }
}