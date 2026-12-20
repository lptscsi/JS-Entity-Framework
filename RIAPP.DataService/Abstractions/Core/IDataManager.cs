using RIAPP.DataService.Core.Types;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Provides per-set hooks during change-set processing.</summary>
    public interface IDataManager
    {
        /// <summary>Runs after the service has executed the submitted changes.</summary>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <returns>A task that completes when the execution callback has finished.</returns>
        Task AfterExecuteChangeSet(ChangeSetRequest changeSet);

        /// <summary>Runs the post-commit hook with the related results to refresh.</summary>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="refreshResult">Collection to receive related rows for the response.</param>
        /// <returns>A task that completes when related results have been collected.</returns>
        Task AfterChangeSetCommited(ChangeSetRequest changeSet, SubResultList refreshResult);
    }
}