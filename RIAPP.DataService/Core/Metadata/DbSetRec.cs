using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>
    /// Запись о наборе данных и его полях
    /// </summary>
    /// <param name="dbSetInfo"></param>
    /// <param name="fieldList"></param>
    public record DbSetRec(DbSetInfo dbSetInfo, FieldsList fieldList);
}
