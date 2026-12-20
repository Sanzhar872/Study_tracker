import SubjectManager from "../components/SubjectManager";

export default function ManagePage() {
  return (
    <div className="manage-wrap">
      <div className="page-intro">
        <div>
          <h1 className="page-title">Предметы и темы</h1>
          <p className="page-subtitle">
            Управляйте списком предметов, цветами и уровнем освоения каждой темы
          </p>
        </div>
      </div>
      <SubjectManager />
    </div>
  );
}
