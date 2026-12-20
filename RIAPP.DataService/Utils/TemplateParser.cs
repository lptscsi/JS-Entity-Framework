using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace RIAPP.DataService.Utils
{
    /// <summary>Parses embedded code templates and expands named substitutions.</summary>
    public class TemplateParser
    {
        private const char LEFT_CHAR1 = '{';
        private const char RIGHT_CHAR1 = '}';
        private const char LEFT_CHAR2 = '<';
        private const char RIGHT_CHAR2 = '>';
        private readonly LinkedList<Part> list = new();
        private Lazy<IEnumerable<DocPart>> DocParts { get; }

        /// <summary>Parses the supplied template text under a resource name.</summary>
        /// <param name="templateName">Name used to look up the template.</param>
        /// <param name="template">Template text to process.</param>
        public TemplateParser(string templateName, string template) :
            this(templateName, () => template)
        {
            DocParts = new Lazy<IEnumerable<DocPart>>(() => ParseTemplate(templateName), true);
        }

        /// <summary>Loads template text through the supplied provider.</summary>
        /// <param name="templateName">Name used to look up the template.</param>
        /// <param name="templateProvider">Provider supplying the named template.</param>
        public TemplateParser(string templateName, Func<string> templateProvider)
        {
            TemplateName = templateName;
            DocParts = new Lazy<IEnumerable<DocPart>>(() => ParseTemplate(templateProvider()), true);
        }


        /// <summary>Identifies the active template for nested expansion.</summary>
        public string TemplateName
        {
            get;
        }

        /// <summary>Splits a placeholder into its name and optional formatting information.</summary>
        /// <param name="str">Text to process.</param>
        /// <param name="IsTemplateRef">Whether the name refers to another template.</param>
        /// <returns>A substitution descriptor that retains the template reference flag.</returns>
        private DocPart GetDocPart(string str, bool IsTemplateRef = false)
        {
            string[] parts = [.. str.Split(':').Select(s => s.Trim())];

            return new DocPart
            {
                isTemplateRef = IsTemplateRef,
                isPlaceHolder = true,
                value = parts[0].Trim(),
                format = parts.Length > 1 ? parts[1] : null
            };
        }

        /// <summary>Tokenizes literal text, placeholders and nested references.</summary>
        /// <param name="template">Template text to process.</param>
        /// <returns>The parsed document parts in source order.</returns>
        private IEnumerable<DocPart> ParseTemplate(string template)
        {
            char? prevChar = null;
            bool isPlaceHolder1 = false;
            bool isPlaceHolder2 = false;
            LinkedList<DocPart> list = new();

            StringBuilder sb = new(512);

            char[] chars = template.ToCharArray();
            for (int i = 0; i < chars.Length; ++i)
            {
                char ch = chars[i];


                if (ch == LEFT_CHAR1)
                {
                    if (prevChar == LEFT_CHAR1)
                    {
                        if (sb.Length > 0)
                        {
                            list.AddLast(new DocPart { isPlaceHolder = false, value = sb.ToString() });
                            sb = new StringBuilder();
                        }
                        isPlaceHolder1 = true;
                    }
                    else if (prevChar == LEFT_CHAR2)
                    {
                        sb.Append(prevChar);
                    }
                }
                else if (ch == LEFT_CHAR2)
                {
                    if (prevChar == LEFT_CHAR2)
                    {
                        if (sb.Length > 0)
                        {
                            list.AddLast(new DocPart { isPlaceHolder = false, value = sb.ToString() });
                            sb = new StringBuilder();
                        }
                        isPlaceHolder2 = true;
                    }
                    else if (prevChar == LEFT_CHAR1)
                    {
                        sb.Append(prevChar);
                    }
                }
                else if (isPlaceHolder1 && ch == RIGHT_CHAR1)
                {
                    if (prevChar == RIGHT_CHAR1)
                    {
                        list.AddLast(GetDocPart(sb.ToString(), IsTemplateRef: false));
                        isPlaceHolder1 = false;
                        sb = new StringBuilder();
                    }
                }
                else if (isPlaceHolder2 && ch == RIGHT_CHAR2)
                {
                    if (prevChar == RIGHT_CHAR2)
                    {
                        list.AddLast(GetDocPart(sb.ToString(), IsTemplateRef: true));
                        isPlaceHolder2 = false;
                        sb = new StringBuilder();
                    }
                }
                else if ((isPlaceHolder1 && prevChar == RIGHT_CHAR1) || (isPlaceHolder2 && prevChar == RIGHT_CHAR2) || (!isPlaceHolder1 && prevChar == LEFT_CHAR1) || (!isPlaceHolder2 && prevChar == LEFT_CHAR2))
                {
                    sb.Append(prevChar);
                    sb.Append(ch);
                }
                else
                {
                    sb.Append(ch);
                }

                prevChar = ch;
            }

            if (sb.Length > 0)
            {
                list.AddLast(new DocPart { isPlaceHolder = false, value = sb.ToString() });
            }

            return list;
        }

        /// <summary>Visits the cached template parts in document order.</summary>
        /// <param name="partHandler">Callback invoked for each parsed part.</param>
        private void ProcessParts(Action<DocPart> partHandler)
        {
            foreach (DocPart part in DocParts.Value)
            {
                partHandler(part);
            }
        }

        /// <summary>Expands substitutions and template references in the active context.</summary>
        /// <param name="dic">Values for template substitutions.</param>
        /// <param name="valueGetter">Callback resolving template placeholders.</param>
        private void Execute(IDictionary<string, Func<Context, string>> dic, Func<Context, Part, string> valueGetter)
        {
            if (dic == null)
            {
                dic = new Dictionary<string, Func<Context, string>>();
            }

            list.Clear();

            ProcessParts(part =>
            {
                if (!part.isPlaceHolder)
                {
                    list.AddLast(new Part(TemplateName, string.Empty, (Context context) => part.value, false));
                }
                else
                {
                    string name = part.value;

                    if (part.isTemplateRef)
                    {
                        TemplateParser parser = GetTemplate(name, dic);

                        list.AddLast(new Part(TemplateName, name, (Context context) =>
                        {
                            return parser.ToString(dic, valueGetter);
                        }, true));
                    }
                    else if (dic.TryGetValue(name, out Func<Context, string> fn))
                    {
                        list.AddLast(new Part(TemplateName, name, fn, false));
                    }
                }
            });
        }

        /// <summary>Renders the template with the supplied substitutions.</summary>
        /// <param name="dic">Values for template substitutions.</param>
        /// <param name="valueGetter">Callback resolving template placeholders.</param>
        /// <returns>The expanded source text.</returns>
        public virtual string ToString(IDictionary<string, Func<Context, string>> dic, Func<Context, Part, string> valueGetter = null)
        {
            if (valueGetter == null)
            {
                valueGetter = (ctxt, part) => part.ValueGetter(ctxt);
            }

            Execute(dic, valueGetter);
            Context context = new(list);

            StringBuilder sb = new();

            foreach (Part item in list)
            {
                string value = valueGetter(context, item);
                sb.Append(value);
            }

            string result = sb.ToString();
            return Regex.Replace(result, @"^\s+$[\r\n]*", string.Empty, RegexOptions.Multiline);
        }

        /// <summary>Describes a named substitution or nested template reference.</summary>
        /// <param name="templateName">Name used to look up the template.</param>
        /// <param name="name">Identifier of the placeholder within the template.</param>
        /// <param name="valueGetter">Callback resolving template placeholders.</param>
        /// <param name="IsTemplateRef">Whether the name refers to another template.</param>
        public class Part(string templateName, string name, Func<TemplateParser.Context, string> valueGetter, bool IsTemplateRef = false)
        {
            /// <summary>Indicates whether this part expands another template.</summary>
            public bool IsTemplateRef
            {
                get;
            } = IsTemplateRef;

            /// <summary>Identifies the template containing the part.</summary>
            public string TemplateName
            {
                get;
            } = templateName;

            /// <summary>Names the substitution to resolve.</summary>
            public string Name
            {
                get;
            } = name;

            /// <summary>Supplies the value to insert for this part.</summary>
            public Func<Context, string> ValueGetter
            {
                get;
            } = valueGetter;
        }

        /// <summary>Carries the active template expansion stack.</summary>
        public class Context
        {
            /// <summary>Initializes the context with the active stack.</summary>
            /// <param name="parts">Parsed template fragments.</param>
            internal Context(LinkedList<Part> parts)
            {
                Parts = [.. parts];
            }

            /// <summary>Tracks nested parts during expansion.</summary>
            public List<Part> Parts
            {
                get;
            }
        }

        /// <summary>Resolves a named template for nested expansion.</summary>
        /// <param name="name">Name used to identify the declaration.</param>
        /// <param name="dic">Values for template substitutions.</param>
        /// <returns>The parser for the referenced template.</returns>
        protected virtual TemplateParser GetTemplate(string name, IDictionary<string, Func<Context, string>> dic)
        {
            throw new NotImplementedException();
        }

        private struct DocPart
        {
            /// <summary>Indicates a reference to another template.</summary>
            public bool isTemplateRef;
            /// <summary>Identifies a substitution within the template text.</summary>
            public bool isPlaceHolder;
            /// <summary>Holds the literal text or substitution name.</summary>
            public string value;
            /// <summary>Provides the optional formatting expression.</summary>
            public string format;
        }
    }
}