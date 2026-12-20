using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Loads embedded templates used by the source generators.</summary>
    /// <param name="ID">Embedded template identifier.</param>
    public class CodeGenTemplate(string ID) : TemplateParser(ID, () => GetTemplate(ID))
    {
        private const string NAMESPACE = "RIAPP.DataService.Resources";

        /// <summary>Reads a named resource from the generator assembly.</summary>
        /// <param name="ID">Embedded template identifier.</param>
        /// <returns>The template source.</returns>
        private static string GetTemplate(string ID)
        {
            System.Reflection.Assembly a = typeof(CodeGenTemplate).Assembly;
            string[] resNames = a.GetManifestResourceNames();
            using (Stream stream = a.GetManifestResourceStream(string.Format("{0}.{1}", NAMESPACE, ID)))
            {
                if (null == stream)
                {
                    throw new Exception("Can not find embedded string resource: \"" + ID + "\"");
                }
                StreamReader rd = new(stream, Encoding.UTF8);
                string txt = rd.ReadToEnd();
                return txt;
            }
        }

        /// <summary>Resolves a template with its substitution values.</summary>
        /// <param name="name">Template resource name.</param>
        /// <param name="dic">Values for template substitutions.</param>
        /// <returns>A parser configured for the requested template.</returns>
        protected override TemplateParser GetTemplate(string name, IDictionary<string, Func<Context, string>> dic)
        {
            return new CodeGenTemplate(name);
        }
    }
}