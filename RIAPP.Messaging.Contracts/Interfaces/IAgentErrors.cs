namespace RIAPP.Messaging
{
    /// <summary>
    /// Аргументы события ошибки
    /// </summary>
    public class AgentErrorArgs : EventArgs
    {
        public readonly Exception Error;

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="ex"></param>
        public AgentErrorArgs(Exception ex)
        {
            Error = ex;
        }
    }


    /// <summary>
    /// Интерфейс реализуемый агентами для возвращения информации об ошибках
    /// </summary>
    public interface IAgentErrors
    {
        public event EventHandler<AgentErrorArgs> ErrorOccurred;
    }
}
