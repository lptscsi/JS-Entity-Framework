namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Controls whether clients may request generated source.</summary>
    public interface ICodeGenConfig
    {
        /// <summary>Indicates whether the service accepts code generation requests.</summary>
        bool IsCodeGenEnabled { get; }
    }
}