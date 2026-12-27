namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Provides access to the server-side method behind a client signature.</summary>
    public static class MethodDescriptionEx
    {
        /// <summary>Retrieves dispatch information for a method descriptor.</summary>
        /// <param name="methodDescription">Signature declaring the parameter.</param>
        /// <returns>The underlying reflected method data.</returns>
        public static MethodInfoData GetMethodData(this MethodDescription methodDescription)
        {
            return methodDescription._methodData;
        }
    }
}