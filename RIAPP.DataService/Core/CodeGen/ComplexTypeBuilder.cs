using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Accumulates TypeScript declarations for nested entity fields.</summary>
    /// <param name="dotNet2TS">Type mapper shared by the generated declarations.</param>
    public class ComplexTypeBuilder(DotNet2TS dotNet2TS)
    {
        private readonly Dictionary<string, string> _complexTypes = [];
        private readonly DotNet2TS _dotNet2TS = dotNet2TS ?? throw new ArgumentNullException(nameof(dotNet2TS));

        /// <summary>Emit typed wrappers for clients with the Proxy runtime.</summary>
        public bool UseComplexPropertyProxies { get; init; }

        private static string TrimEnd(string s)
        {
            if (!string.IsNullOrEmpty(s))
            {
                return s.TrimEnd('\r', '\n', '\t', ' ');
            }

            return string.Empty;
        }

        /// <summary>Registers a nested field as a generated complex type.</summary>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="level">Current nesting depth.</param>
        /// <returns>The generated client type name.</returns>
        public string CreateComplexType(DbSetInfo dbSetInfo, Field fieldInfo, int level)
        {
            string typeName;
            if (level == 0)
            {
                typeName = string.Format("{0}_{1}", dbSetInfo.dbSetName, fieldInfo.fieldName);
            }
            else
            {
                //to prevent names collision the type name is a three part name
                typeName = string.Format("{0}_{1}{2}", dbSetInfo.dbSetName, fieldInfo.fieldName, level);
            }
            List<string> children = [];
            fieldInfo.SetTypeScriptDataType(typeName);

            StringBuilder sbProperties = new();
            StringBuilder sbFieldsDef = new();
            StringBuilder sbFieldsInit = new();
            StringBuilder sbInterfaceFields = new();

            void AddProperty(Field f, string dataType)
            {
                sbProperties.AppendFormat("\tget {0}(): {2} {{ return this.getValue('{1}'); }}", f.fieldName,
                    f.GetFullName(), dataType);
                sbProperties.AppendLine();
                if (!f.isReadOnly)
                {
                    sbProperties.AppendFormat("\tset {0}(v: {2}) {{ this.setValue('{1}', v); }}", f.fieldName,
                        f.GetFullName(), dataType);
                    sbProperties.AppendLine();
                }
            }

            void AddCalculatedProperty(Field f, string dataType)
            {
                sbProperties.AppendFormat("\tget {0}(): {2} {{ return this.getEntity()._getCalcFieldVal('{1}'); }}",
                    f.fieldName, f.GetFullName(), dataType);
                sbProperties.AppendLine();
            }

            void AddComplexProperty(Field f, string dataType)
            {
                sbProperties.AppendFormat(
                    "\tget {0}(): {1} {{ if (!this._{0}) {{this._{0} = new {1}('{0}', this);}} return this._{0}; }}",
                    f.fieldName, dataType);
                sbProperties.AppendLine();
                sbFieldsDef.AppendFormat("\tprivate _{0}: {1} | null;", f.fieldName, dataType);
                sbFieldsDef.AppendLine();
                sbFieldsInit.AppendFormat("\t\tthis._{0} = null;", f.fieldName);
                sbFieldsInit.AppendLine();
            }

            fieldInfo.nested.ForEach(f =>
            {
                if (f.fieldType == FieldType.Navigation)
                {
                    throw new InvalidOperationException("Navigation fields are not allowed on complex type properties");
                }

                bool isGroup = f.fieldType == FieldType.Object;
                string enumNames = isGroup ? null : TypeScriptHelper.GetEnumNames(dbSetInfo, f, _dotNet2TS);
                string type = isGroup ? CreateComplexType(dbSetInfo, f, level + 1) : enumNames ?? GetFieldDataType(f);
                if (!isGroup && f.isNullable && (UseComplexPropertyProxies || enumNames != null))
                {
                    type += " | null";
                }
                if (UseComplexPropertyProxies)
                {
                    if (isGroup)
                    {
                        children.Add($"{f.fieldName}: {type}");
                    }

                    string modifier = isGroup || f.isReadOnly || f.fieldType == FieldType.Calculated ? "readonly " : "";
                    sbInterfaceFields.AppendLine($"\t{modifier}{f.fieldName}: {type};");
                }
                else if (isGroup)
                {
                    AddComplexProperty(f, type);
                }
                else if (f.fieldType == FieldType.Calculated)
                {
                    AddCalculatedProperty(f, type);
                }
                else
                {
                    AddProperty(f, type);
                }
            });

            string templateName = "RootComplexProperty.txt";
            if (level > 0)
            {
                templateName = "ChildComplexProperty.txt";
            }

            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "PROPERTIES", (context) => TrimEnd(sbProperties.ToString()) },
                { "TYPE_NAME", (context) => typeName },
                { "FIELDS_DEF", (context) => sbFieldsDef.ToString() },
                { "FIELDS_INIT", (context) => sbFieldsInit.ToString() },
                { "DECLARATION", _ => UseComplexPropertyProxies
                    ? $"export interface {typeName} {{\n{TrimEnd(sbInterfaceFields.ToString())}\n}}\n" : string.Empty },
                { "CHILDREN", _ => UseComplexPropertyProxies ? ", {" + string.Join(", ", children) + "}" : string.Empty }
            };

            string complexType = new CodeGenTemplate(templateName).ToString(dic);

            _complexTypes.Add(typeName, complexType);
            return typeName;
        }

        /// <summary>Renders accumulated complex type definitions.</summary>
        /// <returns>The combined TypeScript declarations.</returns>
        public string GetComplexTypes()
        {
            StringBuilder sb = new(1024);
            _complexTypes.Values.ToList().ForEach(typeDef =>
            {
                sb.AppendLine(typeDef);
                sb.AppendLine();
            });
            return sb.ToString().TrimEnd('\r', '\n');
        }

        private static string GetFieldDataType(Field fieldInfo) => DotNet2TS.DataTypeToTypeName(fieldInfo.dataType);
    }
}