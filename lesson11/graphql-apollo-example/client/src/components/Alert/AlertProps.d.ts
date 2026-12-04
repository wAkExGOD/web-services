import { ButtonHTMLAttributes } from "react";

export interface AlertProps{
    skin? : 'error' | 'success' | 'info',
    message: string
}
