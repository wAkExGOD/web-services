import { FC } from "react";
import { AlertProps } from "./AlertProps";
const Alert: FC<AlertProps> = ({message}) =>
    <div className={`alert-msg`}>
{message}
</div>
export default Alert;