namespace RIAPP.DataService.Core
{
    /// <summary>Exposes the service and its dependencies to request handlers.</summary>
    public interface IDataServiceComponent
    {
        /// <summary>Provides the container for the current service scope.</summary>
        IServiceContainer ServiceContainer { get; }

        /// <summary>Identifies the domain service handling this operation.</summary>
        BaseDomainService DataService { get; }
    }
}