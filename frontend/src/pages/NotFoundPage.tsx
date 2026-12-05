import { Link } from "react-router-dom";
import { PageHeader } from "../components/Misc";

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Página não encontrada" subtitle="O endereço acessado não existe no Anhangá." />
      <Link className="btn" to="/">
        Voltar à visão geral
      </Link>
    </>
  );
}
