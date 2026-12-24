import privacyMarkdown from "../../content/privacy-policy.md?raw";
import PolicyPage from "./PolicyPage";

function PrivacyPolicy() {
  return <PolicyPage title="Privacy Policy" markdown={privacyMarkdown} />;
}

export default PrivacyPolicy;
