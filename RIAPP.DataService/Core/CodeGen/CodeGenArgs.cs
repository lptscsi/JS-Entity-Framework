namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Describes a request for generated service or client source.</summary>
    /// <param name="lang">Language identifier used for provider selection.</param>
    public class CodeGenArgs(string lang)
    {
        /// <summary>Selects the registered language provider.</summary>
        public string lang
        {
            get;
            private set;
        } = lang;

        /// <summary>Supplies optional text to include in generated output.</summary>
        public string comment
        {
            get;
            set;
        }

        /// <summary>Selects draft metadata when supported by the provider.</summary>
        public bool isDraft
        {
            get;
            set;
        }
    }
}
