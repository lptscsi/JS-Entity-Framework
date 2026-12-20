using RIAPP.DataService.Utils;
using System.Linq;
using System.Text;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Builds key predicates and attaches processing state to submitted rows.</summary>
    public static class RowInfoEx
    {
        /// <summary>Deserializes the row's key fields in metadata order.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        /// <returns>The typed key components.</returns>
        public static object[] GetPKValues(this RowInfo rowInfo, IDataHelper dataHelper)
        {
            DbSetInfo dbSetInfo = rowInfo.GetDbSetInfo();
            System.Type entityType = dbSetInfo.GetEntityType();
            Field[] finfos = dbSetInfo.GetPKFields();
            object[] result = new object[finfos.Length];
            for (int i = 0; i < finfos.Length; ++i)
            {
                ValueChange fv = rowInfo.values.Single(v => v.fieldName == finfos[i].fieldName);
                result[i] = dataHelper.DeserializeField(entityType, finfos[i], fv.val);
            }
            return result;
        }

        /// <summary>Builds a predicate with one parameter per key field.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A conjunction of key comparisons in metadata order.</returns>
        public static string GetWherePKPredicate(this RowInfo rowInfo)
        {
            DbSetInfo dbSetInfo = rowInfo.GetDbSetInfo();
            Field[] pkFieldsInfo = dbSetInfo.GetPKFields();
            StringBuilder sb = new();
            for (int i = 0; i < pkFieldsInfo.Length; ++i)
            {
                if (i > 0)
                {
                    sb.Append(" and ");
                }
                sb.Append($"{pkFieldsInfo[i].fieldName}.Equals(@{i})");
            }
            string predicate = sb.ToString();
            return predicate;
        }

        /// <summary>Combines serialized key components into a row identifier.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The key text in primary-key order.</returns>
        public static string GetRowKeyAsString(this RowInfo rowInfo)
        {
            Field[] finfos = rowInfo.GetDbSetInfo().GetPKFields();
            string[] vals = new string[finfos.Length];
            for (int i = 0; i < finfos.Length; ++i)
            {
                ValueChange fv = rowInfo.values.Single(v => v.fieldName == finfos[i].fieldName);
                vals[i] = fv.val;
            }
            return string.Join(";", vals);
        }

        /// <summary>Gets the set used to interpret the submitted fields.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The associated set definition.</returns>
        public static DbSetInfo GetDbSetInfo(this RowInfo rowInfo)
        {
            return rowInfo._dbSetInfo;
        }

        /// <summary>Binds the row to its set's metadata.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="dbSetInfo">Metadata for the entity set.</param>
        public static void SetDbSetInfo(this RowInfo rowInfo, DbSetInfo dbSetInfo)
        {
            rowInfo._dbSetInfo = dbSetInfo;
        }

        /// <summary>Retrieves the state shared by change-processing stages.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>The row's current processing state.</returns>
        public static EntityChangeState GetChangeState(this RowInfo rowInfo)
        {
            return rowInfo._changeState;
        }

        /// <summary>Attaches entity and relationship state to a submitted row.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="changeState">Change tracking information for the submitted row.</param>
        public static void SetChangeState(this RowInfo rowInfo, EntityChangeState changeState)
        {
            rowInfo._changeState = changeState;
        }
    }
}