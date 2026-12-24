import termsMarkdown from "../../content/terms-of-service.md?raw";
import PolicyPage from "./PolicyPage";

function TermsOfService() {
  return <PolicyPage title="Terms of Service" markdown={termsMarkdown} />;
}

export default TermsOfService;
