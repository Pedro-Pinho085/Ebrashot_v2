// Workers embutidos pelo Vite (`?worker&inline`): o código vai junto no bundle (funciona também na prévia de arquivo único)
declare module '*?worker&inline' {
  const WorkerCtor: { new (): Worker };
  export default WorkerCtor;
}
