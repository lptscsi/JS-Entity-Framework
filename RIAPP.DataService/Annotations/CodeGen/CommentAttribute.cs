using System;

namespace RIAPP.DataService.Annotations.CodeGen
{
    /// <summary>Supplies descriptive text for generated client code.</summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Struct | AttributeTargets.Enum, Inherited = false)]
    public class CommentAttribute : Attribute
    {
        /// <summary>Provides the text emitted by the generator.</summary>
        public string Text { get; set; }
    }
}