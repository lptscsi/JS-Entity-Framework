using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Utils;
using System;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Coordinates construction and reuse of runtime service metadata.</summary>
    public static class MetadataHelper
    {
        private static readonly MetadataCache _metadataCache = new();

        /// <summary>Obtains the cached service model or builds it from the supplied schema.</summary>
        /// <param name="domainService">Domain service handling the request.</param>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The initialized runtime metadata.</returns>
        public static RunTimeMetadata GetInitializedMetadata(
            BaseDomainService domainService,
            IDataHelper dataHelper,
            IValueConverter valueConverter)
        {
            RunTimeMetadata result = _metadataCache.GetOrAdd(domainService.GetType(), (svcType) =>
            {
                RunTimeMetadata runTimeMetadata = null;

                try
                {
                    DesignTimeMetadata designTimeMetadata = ((IMetaDataProvider)domainService).GetDesignTimeMetadata(false);
                    runTimeMetadata = InitMetadata(domainService, designTimeMetadata, dataHelper, valueConverter);
                }
                catch (Exception ex)
                {
                    domainService._OnError(ex);
                    throw new DummyException(ex.Message, ex);
                }

                return runTimeMetadata;
            });

            return result;
        }

        /// <summary>Builds the runtime model from the provider's design-time schema.</summary>
        /// <param name="domainService">Domain service handling the request.</param>
        /// <param name="designTimeMetadata">Schema supplied by the domain service.</param>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <returns>The model with resolved fields, operations and relationships.</returns>
        private static RunTimeMetadata InitMetadata(BaseDomainService domainService,
            DesignTimeMetadata designTimeMetadata,
            IDataHelper dataHelper,
            IValueConverter valueConverter)
        {
            RunTimeMetadataBuilder runTimeMetadataBuilder = new(domainService.GetType(), designTimeMetadata, dataHelper, valueConverter);

            try
            {
                return runTimeMetadataBuilder.Build();
            }
            catch (Exception ex)
            {
                domainService._OnError(ex);
                throw new DummyException(ex.Message, ex);
            }
        }
    }
}