using RIAPP.DataService.Annotations.CodeGen;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Maps CLR models to TypeScript and tracks declarations required by the client.</summary>
    /// <param name="valueConverter">Converter used to map scalar types.</param>
    /// <param name="onClientTypeAdded">Callback for newly discovered client types.</param>
    public class DotNet2TS(IValueConverter valueConverter, Action<Type> onClientTypeAdded) : IDisposable
    {
        // a container for available services (something like dependency injection container)
        // maps type name to its definition
        private readonly Dictionary<string, string> _tsTypes = [];
        private readonly Dictionary<Type, string> _enumAliases = [];
        private readonly HashSet<string> _enumNames = [];

        /// <summary>Returns the member-name type when this enum is part of the client.</summary>
        internal string GetEnumAlias(Type type) => _enumAliases.GetValueOrDefault(type);
        private readonly IValueConverter _valueConverter = valueConverter ?? throw new ArgumentNullException(nameof(valueConverter));
        private readonly Action<Type> _onClientTypeAdded = onClientTypeAdded ?? delegate { };

        /// <summary>Registers a CLR type and its dependencies.</summary>
        /// <param name="t">CLR type to expose to the client.</param>
        /// <returns>The TypeScript representation of the type.</returns>
        public string RegisterType(Type t)
        {
            bool isArray = t.IsArray;
            bool isEnumerable = false;
            string result = "any";

            try
            {
                if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(IEnumerable<>))
                {
                    t = t.GetGenericArguments().First();
                    isEnumerable = true;
                }
                else if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(List<>))
                {
                    t = t.GetGenericArguments().First();
                    isEnumerable = true;
                }
                else if (isArray)
                {
                    isEnumerable = true;
                    t = t.GetElementType();
                }
                else if (t != typeof(string) && typeof(IEnumerable).IsAssignableFrom(t))
                {
                    isEnumerable = true;
                    return "any[]";
                }
                else if (t == typeof(object))
                {
                    return "any";
                }

                Type underlying = Nullable.GetUnderlyingType(t);
                if (underlying?.IsEnum == true)
                {
                    string nullable = RegisterType(underlying) + " | null";
                    return isEnumerable ? $"({nullable})[]" : nullable;
                }

                if (t.IsEnum)
                {
                    return RegisterComplexType(t, isArray, isEnumerable, true);
                }

                DataType dtype = _valueConverter.DataTypeFromType(t);
                result = DataTypeToTypeName(dtype);

                if (isArray || isEnumerable)
                {
                    result = string.Format("{0}[]", result);
                }

                return result;
            }
            catch (UnsupportedTypeException)
            {
                //complex type
                return RegisterComplexType(t, isArray, isEnumerable, false);
            }
        }

        /// <summary>Registers a model, enumeration or collection for client generation.</summary>
        /// <param name="t">CLR type to expose to the client.</param>
        /// <param name="isArray">True if the registered type is an array.</param>
        /// <param name="isEnumerable">True if the CLR type is a sequence.</param>
        /// <param name="isEnum">True for an enumeration.</param>
        /// <returns>The TypeScript name including any collection suffix.</returns>
        protected internal string RegisterComplexType(Type t, bool isArray, bool isEnumerable, bool isEnum)
        {
            string typeName = isEnum ? t.Name : string.Format("I{0}", t.Name);
            TypeNameAttribute typeNameAttr = t.GetCustomAttributes(typeof(TypeNameAttribute), false).OfType<TypeNameAttribute>().FirstOrDefault();
            if (typeNameAttr != null)
            {
                typeName = typeNameAttr.Name;
            }

            if (!isEnum)
            {
                ExtendsAttribute extendsAttr = t.GetCustomAttributes(typeof(ExtendsAttribute), false).OfType<ExtendsAttribute>().FirstOrDefault();
                StringBuilder extendsSb = null;
                if (extendsAttr != null && extendsAttr.InterfaceNames.Length > 0)
                {
                    extendsSb = new StringBuilder("extends ");
                    bool isFirst = true;
                    foreach (string intfName in extendsAttr.InterfaceNames)
                    {
                        if (!isFirst)
                        {
                            extendsSb.Append(", ");
                        }

                        extendsSb.Append(intfName);
                        isFirst = false;
                    }
                }
                if (_enumNames.Contains(typeName))
                {
                    throw new InvalidOperationException($"Client type '{typeName}' conflicts with an enum.");
                }
                GetTypeInterface(t, typeName, extendsSb?.ToString());
            }
            else
            {
                GetTSEnum(t, typeName);
                typeName += "Enum";
            }

            if (isArray || isEnumerable)
            {
                return string.Format("{0}[]", typeName);
            }

            return typeName;
        }

        /// <summary>Appends a documentation comment to generated source.</summary>
        /// <param name="sb">Destination for the generated text.</param>
        /// <param name="comment">Optional comment to include in generated source.</param>
        protected internal static void AddComment(StringBuilder sb, string comment)
        {
            sb.AppendLine("/*");
            sb.Append('\t');
            sb.AppendLine(comment);
            sb.AppendLine("*/");
        }

        /// <summary>Checks whether a client type name has already been claimed.</summary>
        /// <param name="name">Name used to identify the declaration.</param>
        /// <returns>True when the name is registered.</returns>
        public bool IsTypeNameRegistered(string name)
        {
            return _tsTypes.ContainsKey(name) || _enumNames.Contains(name);
        }

        /// <summary>Renders an interface from the model's exposed properties.</summary>
        /// <param name="t">CLR type to expose to the client.</param>
        /// <param name="typeName">Type name emitted to client code.</param>
        /// <param name="extends">Base interfaces to include in the declaration.</param>
        /// <returns>The TypeScript interface declaration.</returns>
        protected internal string GetTypeInterface(Type t, string typeName, string extends)
        {
            if (t == typeof(Type))
            {
                throw new ArgumentException("Can not generate interface for a System.Type");
            }

            string name = typeName;
            if (string.IsNullOrEmpty(typeName))
            {
                name = RegisterType(t);
            }

            if (_tsTypes.ContainsKey(name))
            {
                return _tsTypes[name];
            }

            CommentAttribute commentAttr = t.GetCustomAttributes(typeof(CommentAttribute), false).OfType<CommentAttribute>().FirstOrDefault();

            StringBuilder sb = new();
            if (commentAttr != null && !string.IsNullOrWhiteSpace(commentAttr.Text))
            {
                AddComment(sb, commentAttr.Text);
            }
            sb.AppendFormat("export interface {0}", name);
            if (!string.IsNullOrWhiteSpace(extends))
            {
                sb.Append(' ');
                sb.Append(extends);
            }
            sb.AppendLine();
            sb.AppendLine("{");
            System.Reflection.PropertyInfo[] objProps = t.GetProperties();
            foreach (System.Reflection.PropertyInfo propInfo in objProps)
            {
                sb.AppendFormat("\t{0}{1}:{2};", propInfo.CanWrite ? "" : "readonly ", propInfo.Name, RegisterType(propInfo.PropertyType));
                sb.AppendLine();
            }
            sb.AppendLine("}");
            _tsTypes.Add(name, sb.ToString());
            _onClientTypeAdded(t);
            return _tsTypes[name];
        }

        /// <summary>Renders a CLR enumeration for client code.</summary>
        /// <param name="t">CLR type to expose to the client.</param>
        /// <param name="typeName">Type name emitted to client code.</param>
        /// <returns>The TypeScript enum declaration.</returns>
        protected internal string GetTSEnum(Type t, string typeName)
        {
            string name = string.IsNullOrEmpty(typeName) ? t.Name : typeName;
            string runtimeName = name + "Enum";
            if (_enumAliases.TryGetValue(t, out string alias))
            {
                return _tsTypes[alias + "Enum"];
            }

            if (IsTypeNameRegistered(name) || IsTypeNameRegistered(runtimeName))
            {
                throw new InvalidOperationException($"Client enum '{name}' or '{runtimeName}' conflicts with an existing type.");
            }

            CommentAttribute commentAttr =
                t.GetCustomAttributes(typeof(CommentAttribute), false)
                .OfType<CommentAttribute>()
                .FirstOrDefault();

            StringBuilder sb = new();

            if (commentAttr != null && !string.IsNullOrWhiteSpace(commentAttr.Text))
            {
                AddComment(sb, commentAttr.Text);
            }

            sb.AppendLine($"export enum {runtimeName}");
            sb.AppendLine("{");
            var members = Enum.GetNames(t).Select(member =>
                $"\t{member}={Enum.Format(t, Enum.Parse(t, member), "D")}");
            sb.AppendLine(string.Join("," + Environment.NewLine, members));
            sb.AppendLine("}");
            sb.AppendLine();
            sb.AppendLine($"export type {name} = keyof typeof {runtimeName};");
            _enumAliases.Add(t, name);
            _enumNames.Add(name);
            _enumNames.Add(runtimeName);
            _tsTypes.Add(runtimeName, sb.ToString());
            return _tsTypes[runtimeName];
        }

        /// <summary>Combines the registered interface declarations.</summary>
        /// <returns>The generated TypeScript declarations.</returns>
        public string GetInterfaceDeclarations()
        {
            Dictionary<string, string>.ValueCollection vals = _tsTypes.Values;
            StringBuilder sb = new(4096);
            foreach (string str in vals)
            {
                sb.Append(str);
                sb.AppendLine();
            }
            return sb.ToString().TrimEnd('\r', '\n');
        }

        /// <summary>Maps a service scalar type to a client type.</summary>
        /// <param name="dataType">Service type used for conversion.</param>
        /// <returns>The TypeScript type name.</returns>
        public static string DataTypeToTypeName(DataType dataType)
        {
            string fieldType = "any";
            switch (dataType)
            {
                case DataType.Binary:
                    fieldType = "number[]";
                    break;
                case DataType.Bool:
                    fieldType = "boolean";
                    break;
                case DataType.DateTime:
                case DataType.Date:
                case DataType.Time:
                    fieldType = "Date";
                    break;
                case DataType.Integer:
                case DataType.Decimal:
                case DataType.Float:
                    fieldType = "number";
                    break;
                case DataType.Guid:
                case DataType.String:
                    fieldType = "string";
                    break;
            }
            return fieldType;
        }

        /// <summary>Converts a CLR type to the service type system.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <returns>The corresponding metadata type.</returns>
        public DataType DataTypeFromDotNetType(Type type)
        {
            return _valueConverter.DataTypeFromType(type);
        }

        /// <summary>Releases the generator's type registration state.</summary>
        void IDisposable.Dispose()
        {
            // NOOP
        }
    }
}