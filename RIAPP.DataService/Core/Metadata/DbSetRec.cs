using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Pairs a set definition with its resolved field list.</summary>
    /// <param name="dbSetInfo">Metadata for the entity set.</param>
    /// <param name="fieldList">Fields resolved for the entity set.</param>
    public record DbSetRec(DbSetInfo dbSetInfo, FieldsList fieldList);
}
