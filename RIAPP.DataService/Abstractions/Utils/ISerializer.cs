using System;
using System.IO;
using System.Threading.Tasks;

namespace RIAPP.DataService.Utils
{
    /// <summary>Encodes and decodes service payloads.</summary>
    public interface ISerializer
    {
        /// <summary>Serializes an object to the configured wire format.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <returns>The encoded text.</returns>
        string Serialize(object obj);

        /// <summary>Writes a serialized value to the supplied stream.</summary>
        /// <typeparam name="T">Type of the serialized payload.</typeparam>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="stream">Writable destination supplied by the caller.</param>
        /// <returns>A task that completes when the serialized output has been written.</returns>
        Task SerializeAsync<T>(T obj, Stream stream);

        /// <summary>Decodes a payload as a specific runtime type.</summary>
        /// <param name="input">Text to decode.</param>
        /// <param name="targetType">CLR type expected by the caller.</param>
        /// <returns>The deserialized value.</returns>
        object DeSerialize(string input, Type targetType);
    }
}