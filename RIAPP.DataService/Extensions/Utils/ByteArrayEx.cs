namespace RIAPP.DataService.Utils.Extensions
{
    /// <summary>Encodes binary values using the service's decimal byte-list format.</summary>
    public static class ByteArrayEx
    {
        private static readonly string[] BYTES_MAP = new string[256];

        /// <summary>Precomputes text for each possible byte value.</summary>
        static ByteArrayEx()
        {
            for (int i = 0; i < 256; ++i)
            {
                BYTES_MAP[i] = i.ToString();
            }
        }

        /// <summary>Allocates the exact character buffer needed for a bracketed decimal byte list.</summary>
        /// <param name="bytes">Binary data to encode.</param>
        /// <returns>Characters including delimiters and decimal digits.</returns>
        private static char[] ConvertToChars(this byte[] bytes)
        {
            int len = 2;

            for (int i = 0; i < bytes.Length; ++i)
            {
                if (i > 0)
                {
                    ++len; //for comma
                }

                byte val = bytes[i];
                if (val < 10)
                {
                    ++len;
                }
                else if (val < 100)
                {
                    len += 2;
                }
                else
                {
                    len += 3;
                }
            }

            char[] chars = new char[len];

            chars[0] = '[';
            chars[len - 1] = ']';
            int pos = 1;

            foreach (byte val in bytes)
            {
                if (pos > 1)
                {
                    chars[pos++] = ',';
                }
                string str = BYTES_MAP[val];
                foreach (char ch in str)
                {
                    chars[pos++] = ch;
                }
            }

            return chars;
        }

        /// <summary>Writes bytes as a bracketed list of decimal values.</summary>
        /// <param name="bytes">Binary data to encode.</param>
        /// <returns>The encoded list or null for a null input.</returns>
        public static string ConvertToString(this byte[] bytes)
        {
            return bytes == null ? null : new string(ConvertToChars(bytes));
        }
    }
}