using System;

namespace RIAPP.DataService.Utils.Extensions
{
    /// <summary>Provides name casing and binary decoding for wire values.</summary>
    public static class StringEx
    {
        private const string INPUT_ERROR = "Invalid serialized input byte array";

        /// <summary>Uppercases the initial character of multi-character text.</summary>
        /// <param name="str">Text to process.</param>
        /// <returns>The transformed text or the unchanged short input.</returns>
        public static string ToPascalCase(this string str)
        {
            if (string.IsNullOrEmpty(str))
                return str;
            return str.Length > 1 ? Char.ToUpperInvariant(str[0]) + str.Substring(1) : str;
        }

        /// <summary>Lowercases the initial character of multi-character text.</summary>
        /// <param name="str">Text to process.</param>
        /// <returns>The transformed text or the unchanged short input.</returns>
        public static string ToCamelCase(this string str)
        {
            if (string.IsNullOrEmpty(str))
                return str;
            return str.Length > 1 ? Char.ToLowerInvariant(str[0]) + str.Substring(1) : str;
        }

        /// <summary>Validates the byte-list syntax and determines the buffer size.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The number of bytes to allocate.</returns>
        private static int GetBytesCount(string value)
        {
            int i = 0;
            int brace1Pos = -1;
            int brace2Pos = -1;
            int byteCnt = 0;

            char[] lastValue = new char[3];
            int lastValueSize = 0;
            bool lastComma = false;

            try
            {
                foreach (char ch in value)
                {
                    if (ch == '[')
                    {
                        if (lastComma)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (brace1Pos > -1)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }

                        brace1Pos = i;
                    }
                    else if (ch == ']')
                    {
                        if (lastComma)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (brace2Pos > -1)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }

                        lastComma = false;
                        brace2Pos = i;

                        if (lastValueSize > 0)
                        {
                            ++byteCnt;
                        }
                        lastValueSize = 0;
                    }
                    else if (ch == ',')
                    {
                        if (lastComma)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (brace2Pos > -1)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (lastValueSize == 0)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }

                        lastComma = true;
                        ++byteCnt;
                        lastValueSize = 0;
                    }
                    else if (!char.IsWhiteSpace(ch))
                    {
                        if (!char.IsDigit(ch))
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (brace1Pos == -1)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (brace2Pos > -1)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }
                        else if (lastValueSize > 2)
                        {
                            throw new InvalidOperationException(INPUT_ERROR);
                        }

                        lastComma = false;
                        lastValue[lastValueSize++] = ch;
                    }

                    ++i;
                }
            }
            finally
            {
                if (lastComma)
                {
                    throw new InvalidOperationException(INPUT_ERROR);
                }

                if (brace1Pos == -1)
                {
                    throw new InvalidOperationException(INPUT_ERROR);
                }

                if (brace2Pos == -1)
                {
                    throw new InvalidOperationException(INPUT_ERROR);
                }
            }

            return byteCnt;
        }

        /// <summary>Decodes a bracketed list of decimal bytes.</summary>
        /// <param name="value">Value to convert or assign.</param>
        /// <returns>The decoded byte array.</returns>
        public static byte[] ConvertToBinary(this string value)
        {
            if (string.IsNullOrEmpty(value))
                return new byte[0];

            int byteCnt = GetBytesCount(value);
            byte[] result = new byte[byteCnt];

            if (byteCnt == 0)
            {
                return result;
            }

            int cnt = 0;
            char[] lastValue = new char[3];
            int lastValueSize = 0;

            foreach (char ch in value)
            {
                if (ch == ']')
                {
                    if (lastValueSize > 0)
                    {
                        result[cnt++] = byte.Parse(new string(lastValue, 0, lastValueSize));
                    }
                    lastValueSize = 0;

                    return result;
                }
                else if (ch == ',')
                {
                    result[cnt++] = byte.Parse(new string(lastValue, 0, lastValueSize));
                    lastValueSize = 0;
                }
                else if (!char.IsWhiteSpace(ch) && ch != '[')
                {
                    lastValue[lastValueSize++] = ch;
                }
            }


            throw new InvalidOperationException(INPUT_ERROR);
        }
    }
}